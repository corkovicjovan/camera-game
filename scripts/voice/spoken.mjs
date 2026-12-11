// Finds every text the game can speak, by reading the TypeScript source with the type checker.
//
// A spoken text is the argument of each `voice.say(...)` call (the `say` method of src/audio/Voice.ts).
// The script works out every value that the argument can have:
//   - a string, a template, `a ? b : c`, `a ?? b`, `a || b` and `a + b`
//   - a `const`, or a `let` with all the values assigned to it
//   - an item of a list, an object or a Map written in the code: `COUNT_WORDS[i]`,
//     `STEP_TEXT[step].say`, `CHEERS.get(combo)`
//   - a field of an interface, for example `this.mode.title` or `result.headline`: every value that
//     an object literal of that type gives the field in src/
//   - the return values of a function or method that the code calls, and `.toLowerCase()`
//   - a number in a template is tried as 1 and as 2 ("Player 1", "Player 2")
//   - `sentences(a, b)` of src/game/Game.ts joins sentences. Two fields of one object
//     (`this.mode.title`, `this.mode.description`) stay together: the title goes with its own how-to.
// An argument that the script cannot work out is reported, so no spoken text goes unchecked.
import { dirname, join, relative } from 'node:path'
import ts from 'typescript'

const MAX_VALUES = 5000

class Unknown extends Error {
  constructor(node, why) {
    super(why)
    this.node = node
  }
}

/** @returns {{ calls: { where: string, code: string, texts: string[] }[], unknown: { where: string, code: string, why: string }[] }} */
export function spokenTexts(root) {
  const configPath = join(root, 'tsconfig.json')
  const config = ts.parseJsonConfigFileContent(ts.readConfigFile(configPath, ts.sys.readFile).config, ts.sys, dirname(configPath))
  const program = ts.createProgram(config.fileNames, config.options)
  const checker = program.getTypeChecker()
  const sources = program.getSourceFiles().filter((file) => !file.isDeclarationFile && !relative(root, file.fileName).startsWith('..'))
  const where = (node) => {
    const file = node.getSourceFile()
    return `${relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  }

  // Every object-literal field, by the declaration of the interface field it fills
  const fields = new Map()
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const contextual = checker.getContextualType(node)
      const types = contextual ? (contextual.isUnion() ? contextual.types : [contextual]) : []
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property) || !property.name || ts.isComputedPropertyName(property.name)) continue
        for (const type of types) {
          const declaration = type.getProperty(property.name.text)?.declarations?.[0]
          if (!declaration || declaration === property) continue
          if (!fields.has(declaration)) fields.set(declaration, [])
          fields.get(declaration).push({ literal: node, value: property.initializer })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  for (const file of sources) visit(file)

  const symbolOf = (node) => {
    const symbol = checker.getSymbolAtLocation(node)
    return symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
  }
  const unique = (list) => {
    const out = [...new Set(list)]
    if (out.length > MAX_VALUES) throw new Error(`more than ${MAX_VALUES} texts`)
    return out
  }
  const product = (lists) => unique(lists.reduce((acc, list) => acc.flatMap((a) => list.map((b) => a + b)), ['']))

  /** The string literal types of an expression, or null when its type is wider. */
  function literalTypes(node) {
    const type = checker.getTypeAtLocation(node)
    const parts = type.isUnion() ? type.types : [type]
    if (parts.some((t) => !(t.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.Undefined)))) return null
    return parts.filter((t) => t.isStringLiteral()).map((t) => t.value)
  }

  /** The texts of all items of a list or object literal. */
  function items(node, seen) {
    const literal = unwrap(node)
    if (ts.isArrayLiteralExpression(literal)) return unique(literal.elements.flatMap((e) => values(e, seen)))
    if (ts.isObjectLiteralExpression(literal)) {
      return unique(literal.properties.flatMap((p) => ts.isPropertyAssignment(p) ? values(p.initializer, seen) : []))
    }
    if (ts.isIdentifier(literal)) {
      const declaration = symbolOf(literal)?.valueDeclaration
      if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) return items(declaration.initializer, seen)
    }
    if (ts.isElementAccessExpression(literal) || ts.isPropertyAccessExpression(literal)) {
      // A list in a list or object: STEP_TEXT[step] is one of the objects in STEP_TEXT
      return null
    }
    throw new Unknown(node, 'not a list or object written in the code')
  }

  /** The objects that `node` can be, for `node.field`: the items of a list or object literal. */
  function objects(node) {
    const literal = unwrap(node)
    if (ts.isElementAccessExpression(literal)) {
      const base = unwrap(literal.expression)
      const declaration = ts.isIdentifier(base) ? symbolOf(base)?.valueDeclaration : null
      const source = declaration && ts.isVariableDeclaration(declaration) && declaration.initializer ? unwrap(declaration.initializer) : base
      if (ts.isArrayLiteralExpression(source)) return source.elements.map(unwrap)
      if (ts.isObjectLiteralExpression(source)) return source.properties.filter(ts.isPropertyAssignment).map((p) => unwrap(p.initializer))
    }
    return null
  }

  function unwrap(node) {
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) ||
      ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node)) node = node.expression
    return node
  }

  function returns(declaration, seen) {
    if (!declaration.body) throw new Unknown(declaration, 'function without a body')
    if (!ts.isBlock(declaration.body)) return values(declaration.body, seen)
    const found = []
    const walk = (node) => {
      if (ts.isReturnStatement(node) && node.expression) found.push(...values(node.expression, seen))
      else if (!ts.isFunctionLike(node)) ts.forEachChild(node, walk)
    }
    walk(declaration.body)
    return unique(found)
  }

  /** `sentences(...)` of src/game/Game.ts: "Game over" + "Great try!" -> "Game over. Great try!" */
  function sentences(call, seen) {
    const join = (parts) => parts.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ')
    const args = call.arguments.map(unwrap)
    const base = args.every((a) => ts.isPropertyAccessExpression(a)) ? args.map((a) => a.expression.getText()) : []
    if (base.length > 1 && base.every((b) => b === base[0])) {
      // Fields of one object stay together: each game's title with its own how-to
      const declarations = args.map((a) => symbolOf(a.name)?.declarations?.[0])
      const literals = new Set(declarations.flatMap((d) => (fields.get(d) ?? []).map((f) => f.literal)))
      const out = []
      for (const literal of literals) {
        const parts = declarations.map((d) => (fields.get(d) ?? []).filter((f) => f.literal === literal).flatMap((f) => values(f.value, seen)))
        if (parts.some((p) => p.length === 0)) continue
        out.push(...cartesian(parts).map(join))
      }
      return unique(out)
    }
    return unique(cartesian(args.map((a) => values(a, seen))).map(join))
  }

  function cartesian(lists) {
    return lists.reduce((acc, list) => acc.flatMap((a) => list.map((b) => [...a, b])), [[]])
  }

  /** Every text that the expression can be. */
  function values(node, seen = new Set()) {
    node = unwrap(node)
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text]
    if (ts.isNumericLiteral(node)) return [node.text]
    if (ts.isIdentifier(node) && node.text === 'undefined') return []
    if (seen.has(node)) return []
    seen = new Set(seen).add(node)

    const type = checker.getTypeAtLocation(node)
    if (type.flags & ts.TypeFlags.NumberLike) return ['1', '2']
    const literals = literalTypes(node)
    if (literals) return literals

    if (ts.isTemplateExpression(node)) {
      return product([[node.head.text], ...node.templateSpans.flatMap((span) => [values(span.expression, seen), [span.literal.text]])])
    }
    if (ts.isConditionalExpression(node)) return unique([...values(node.whenTrue, seen), ...values(node.whenFalse, seen)])
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind
      if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) {
        return unique([...values(node.left, seen), ...values(node.right, seen)])
      }
      if (op === ts.SyntaxKind.PlusToken) return product([values(node.left, seen), values(node.right, seen)])
    }
    if (ts.isIdentifier(node)) {
      const symbol = symbolOf(node)
      const declaration = symbol?.valueDeclaration
      if (declaration && ts.isVariableDeclaration(declaration)) {
        const found = declaration.initializer ? values(declaration.initializer, seen) : []
        if (declaration.parent.flags & ts.NodeFlags.Const) return found
        // A `let`: also every value assigned to it
        const assigned = []
        const scope = ts.findAncestor(declaration, (n) => ts.isFunctionLike(n) || ts.isSourceFile(n))
        const walk = (n) => {
          if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(n.left) &&
            symbolOf(n.left) === symbol) assigned.push(...values(n.right, seen))
          ts.forEachChild(n, walk)
        }
        walk(scope)
        return unique([...found, ...assigned])
      }
      throw new Unknown(node, `"${node.text}" is not a const or let with a text`)
    }
    if (ts.isElementAccessExpression(node)) {
      const found = items(node.expression, seen)
      if (found) return found
    }
    if (ts.isPropertyAccessExpression(node)) {
      const owners = objects(node.expression)
      if (owners) {
        return unique(owners.flatMap((owner) => {
          const field = ts.isObjectLiteralExpression(owner)
            ? owner.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === node.name.text)
            : null
          if (!field) throw new Unknown(node, `no field "${node.name.text}" in ${owner.getText().slice(0, 40)}`)
          return values(field.initializer, seen)
        }))
      }
      const symbol = symbolOf(node.name)
      const declarations = symbol?.declarations ?? []
      if (declarations.length === 0) throw new Unknown(node, 'unknown field')
      return unique(declarations.flatMap((declaration) => {
        if (ts.isPropertyAssignment(declaration)) return values(declaration.initializer, seen)
        if (ts.isPropertyDeclaration(declaration) && declaration.initializer && !fields.has(declaration)) {
          return values(declaration.initializer, seen)
        }
        if (fields.has(declaration)) return fields.get(declaration).flatMap((f) => values(f.value, seen))
        throw new Unknown(node, `no object in src/ gives a value to "${node.name.text}"`)
      }))
    }
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression)
      if (ts.isPropertyAccessExpression(callee) && ['toLowerCase', 'toUpperCase', 'trim'].includes(callee.name.text)) {
        const method = callee.name.text
        return unique(values(callee.expression, seen).map((s) => s[method]()))
      }
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'get') {
        // MAP.get(key) of `const MAP = new Map([[key, 'text'], ...])`: every value of the map
        const base = unwrap(callee.expression)
        const declaration = ts.isIdentifier(base) ? symbolOf(base)?.valueDeclaration : null
        const created = declaration && ts.isVariableDeclaration(declaration) && declaration.initializer && unwrap(declaration.initializer)
        const entries = created && ts.isNewExpression(created) && created.expression.getText() === 'Map' && created.arguments?.[0]
        if (entries && ts.isArrayLiteralExpression(unwrap(entries))) {
          return unique(unwrap(entries).elements.flatMap((pair) => {
            pair = unwrap(pair)
            if (!ts.isArrayLiteralExpression(pair) || pair.elements.length !== 2) throw new Unknown(pair, 'not a [key, value] pair')
            return values(pair.elements[1], seen)
          }))
        }
      }
      const declaration = checker.getResolvedSignature(node)?.declaration
      if (declaration && ts.isFunctionDeclaration(declaration) && declaration.name?.text === 'sentences' &&
        relative(root, declaration.getSourceFile().fileName) === join('src', 'game', 'Game.ts')) {
        return sentences(node, seen)
      }
      if (declaration && (ts.isFunctionDeclaration(declaration) || ts.isMethodDeclaration(declaration) ||
        ts.isArrowFunction(declaration) || ts.isFunctionExpression(declaration))) return returns(declaration, seen)
    }
    throw new Unknown(node, 'cannot work out this text')
  }

  const calls = []
  const unknown = []
  const findCalls = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'say') {
      const declaration = checker.getResolvedSignature(node)?.declaration
      const file = declaration?.getSourceFile().fileName
      if (file && relative(root, file) === join('src', 'audio', 'Voice.ts')) {
        const argument = node.arguments[0]
        try {
          calls.push({ where: where(node), code: argument.getText(), texts: values(argument) })
        } catch (error) {
          if (!(error instanceof Unknown)) throw error
          unknown.push({ where: where(error.node), code: error.node.getText().slice(0, 80), why: error.message })
        }
      }
    }
    ts.forEachChild(node, findCalls)
  }
  for (const file of sources) findCalls(file)
  return { calls, unknown }
}
