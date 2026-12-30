/** For the site: every packed model is a file of its own and is fetched when it is needed. */
export const files = import.meta.glob<string>('../city/{buildings/*,things/*,cab}/*.mesh', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
  apart = true,
  blocks = import.meta.glob<string>('../city/blocks/*.{bin,first,far,side,mid,near}', {
    eager: true,
    query: '?url',
    import: 'default',
  })
import cars from '../city/things/trucks.bin?url'
export const trucks: string = cars
import others from '../city/things/rides.bin?url'
export const rides: string = others
