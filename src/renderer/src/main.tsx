import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { QuickCapture } from './components/QuickCapture'
import { FocusWidget } from './components/FocusMode'
import { installDropGuard } from './dropguard'
import './styles.css'

installDropGuard(window)

// hetzelfde renderer-bundle wordt ook voor het mini-venster "Snel vastleggen" gebruikt (#capture)
// en voor het zwevende focus-widget (#focus)
const isCapture = window.location.hash === '#capture'
const isFocus = window.location.hash === '#focus'
if (isCapture) document.body.classList.add('capture-body')
if (isFocus) document.body.classList.add('focus-widget-body')

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{isCapture ? <QuickCapture /> : isFocus ? <FocusWidget /> : <App />}</React.StrictMode>
)
