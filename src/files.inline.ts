/** One file for everything: the packed models are inside the page as text. For trying it out from a disk. */
export const files = import.meta.glob<string>('../city/{buildings/*,things/*,cab}/*.mesh', {
    eager: true,
    query: '?inline',
    import: 'default',
  }),
  apart = false,
  blocks = import.meta.glob<string>('../city/blocks/*.{bin,far,side,mid,near}', {
    eager: true,
    query: '?inline',
    import: 'default',
  })
import cars from '../city/things/trucks.bin?inline'
export const trucks: string = cars
import others from '../city/things/rides.bin?inline'
export const rides: string = others
