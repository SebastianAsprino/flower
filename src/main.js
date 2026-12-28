import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';

const target = document.getElementById('app');
target.textContent = ''; // quita el aviso de carga que viene en index.html
export default mount(App, { target });
