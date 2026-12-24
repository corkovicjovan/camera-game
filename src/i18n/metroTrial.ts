import { defineText } from './index'

/** Only the silent renderer comparison page imports these controls. */
export const trialText = defineText({
  title: 'Metro Dash · Renderer comparison',
  nav: 'Replay with',
  scene: 'A robot running between trains, collecting coins and jumping over a hurdle',
  loading: 'Loading…', play: 'Play', pause: 'Pause', replay: 'Replay',
  fallback: 'Canvas 2D (WebGL unavailable)'
}, {
  title: 'Metro Dash · Poređenje prikaza',
  nav: 'Ponovi uz',
  scene: 'Robot trči između vozova, skuplja novčiće i preskače prepreku',
  loading: 'Učitavanje…', play: 'Pokreni', pause: 'Pauza', replay: 'Ponovi',
  fallback: 'Canvas 2D (WebGL nije dostupan)'
})
