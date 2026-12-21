import { precision } from './octagon'
import type { InkStyle } from './style'

function filter(id: string, contents: string) {
  return `<filter id="${id}" filterUnits="userSpaceOnUse" x="-8" y="-8" width="528" height="528"
    color-interpolation-filters="sRGB">${contents}</filter>`
}

function noise(style: InkStyle, frequency: string, octaves: number) {
  return `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}"
    seed="${Math.floor(style.seed) % 997 + 1}" result="grain"/>`
}

function displace(scale: number, result: string) {
  return `<feDisplacementMap in="SourceGraphic" in2="grain" scale="${precision(scale)}"
    xChannelSelector="R" yChannelSelector="G" result="${result}"/>`
}

export function brushFilters(id: string, style: InkStyle) {
  const wash = filter(`${id}-wash`, noise(style, '.08 .116', 3) +
    displace(6 + style.roughness * 7 + style.water * 9, 'wet') +
    `<feGaussianBlur in="wet" stdDeviation="${precision(2.9 + style.water * 4.2)}"/>`)
  const surface = filter(`${id}-surface`, noise(style, '.34 .39', 4) +
    displace(1.2 + style.roughness * 2.6 + style.water * 2.1, 'edge') +
    `<feColorMatrix in="grain" type="matrix"
      values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .38 .44 .36 0 -.04" result="tooth"/>
    <feComposite in="edge" in2="tooth" operator="arithmetic" k1=".45" k2=".74" result="ink"/>
    <feGaussianBlur in="ink" stdDeviation="${precision(.23 + style.water * 1.02)}"/>`)
  return wash + surface
}

export function paperFilter(style: InkStyle) {
  return filter('octaink-paper', noise(style, style.water > .5 ? '.29 .35' : '.36 .43', 4) +
    `<feColorMatrix type="matrix"
      values="0 0 0 0 .31  0 0 0 0 .30  0 0 0 0 .28  .072 .09 .072 0 -.045"/>`)
}
