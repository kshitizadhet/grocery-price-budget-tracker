import { mount } from 'svelte';
import App from './App.svelte';
import './ui/theme.css';

// Ask Safari not to evict our IndexedDB data (ARCHITECTURE §5).
navigator.storage?.persist?.();

mount(App, { target: document.getElementById('app')! });
