// The small badge is also drawn into offline score cards and video frames.
export const crest = ['M0 32 31 2H45L22 26 12 32Z', 'M19 35 48 8 62 5 43 27 27 35ZM35 35 46 29 57 27 52 33Z']

// The top line is a spaced stencil. The large letters share the cut
// angle of the badge. Unknown letters use the same measured line box,
// so a title edit never needs a corresponding SVG or layout change.
const stencil: Record<string, string> = {
  S: 'M52 0H9L0 9V20L8 28H40V36H0V46H44L53 37V26L45 18H13V10H52Z',
  T: 'M0 0H54V11H33V46H21V11H0Z',
  O: 'M11 0H43L54 11V35L43 46H11L0 35V11ZM16 10 12 14V32L16 36H38L42 32V14L38 10Z',
  L: 'M0 0H12V35H52V46H0Z',
  E: 'M0 0H53V10H12V18H46V28H12V36H53V46H0Z',
  N: 'M0 46V0H13L42 29V0H54V46H41L12 17V46Z',
}
const display: Record<string, string> = {
  A: 'M0 142 55 0H99L154 142H112L102 113H52L42 142ZM62 84H92L77 39Z',
  R: 'M0 142V0H116L146 29V73L121 97 155 142H104L64 83V68H101L107 62V41L100 34H41V142Z',
  C: 'M34 0H120L148 28V52H107V43L98 35H52L42 45V97L52 107H99L108 98V89H148V114L120 142H34L0 108V34Z',
}

function row(word: string, big: boolean) {
  const map = big ? display : stencil
  const advance = big ? 161 : 84
  const width = (word.length - 1) * advance + (big ? 148 : 54)
  const size = big ? 142 : 46
  if (![...word].every((letter) => map[letter]))
    return (
      '<text y="' +
      size +
      '" font-family="Arial,sans-serif" font-size="' +
      size * 1.32 +
      '" font-weight="900" textLength="470" lengthAdjust="spacingAndGlyphs">' +
      word +
      '</text>'
    )
  return (
    '<g transform="scale(' +
    470 / width +
    ' 1)">' +
    [...word]
      .map((letter, i) => '<path transform="translate(' + i * advance + ' 0)" d="' + map[letter] + '"/>')
      .join('') +
    '</g>'
  )
}

export function wordmark(name: string) {
  const words = name.toUpperCase().trim().split(/\s+/)
  const bottom = words.pop()!
  const top = words.join(' ')
  return `<svg viewBox="0 0 510 222" fill-rule="evenodd" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="alloy" x1="0" y1="0" x2=".12" y2="1">
        <stop stop-color="#fffdf4"/><stop offset=".61" stop-color="#f3f3ea"/>
        <stop offset="1" stop-color="#c2d2d7"/>
      </linearGradient>
      <linearGradient id="edge">
        <stop stop-color="#ff4f20"/><stop offset=".42" stop-color="#ffae60"/>
        <stop offset="1" stop-color="#fff5cd"/>
      </linearGradient>
    </defs>
    <g transform="translate(33 1) skewX(-9)">
      ${top ? '<g fill="#fff9eb">' + row(top, false) + '</g>' : ''}
      <g fill="url(#alloy)" transform="translate(0 ${top ? 61 : 32})">${row(bottom, true)}</g>
    </g>
    <path fill="url(#edge)" d="M0 222C124 212 273 209 479 214L457 219C307 215 169 216 0 222Z"/>
    <path fill="#ff7336" d="M489 214H504L484 219H470Z"/>
  </svg>`
}
