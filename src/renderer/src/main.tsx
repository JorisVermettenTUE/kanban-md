import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { QuickCapture } from './components/QuickCapture'
import { installDropGuard } from './dropguard'
import './styles.css'

installDropGuard(window)

// hetzelfde renderer-bundle wordt ook voor het mini-venster "Snel vastleggen" gebruikt (#capture)
const isCapture = window.location.hash === '#capture'
if (isCapture) document.body.classList.add('capture-body')

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{isCapture ? <QuickCapture /> : <App />}</React.StrictMode>
)
