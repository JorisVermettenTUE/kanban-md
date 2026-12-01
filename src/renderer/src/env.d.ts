/// <reference types="vite/client" />
import type React from 'react'

declare global {
  // React 19 heeft de globale JSX-namespace verwijderd; we houden JSX.Element beschikbaar.
  namespace JSX {
    type Element = React.JSX.Element
  }
}
export {}
