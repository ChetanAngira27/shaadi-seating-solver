import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import SeatFinder from './components/SeatFinder.jsx'
import './styles.css'

const findId = new URLSearchParams(location.search).get('find')
createRoot(document.getElementById('root')).render(<StrictMode>{findId ? <SeatFinder planId={findId} /> : <App />}</StrictMode>)
