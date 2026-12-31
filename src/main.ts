import { mount } from 'svelte';
import App from './App.svelte';
import './ui/theme.css';

// Ask Safari not to evict our IndexedDB data (ARCHITECTURE §5).
navigator.storage?.persist?.();
// iOS Safari only applies :active (instant press feedback) when a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true });

mount(App, { target: document.getElementById('app')! });
