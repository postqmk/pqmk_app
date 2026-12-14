import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** The page needs a connected keyboard. */
    keyboard?: boolean
  }
}
