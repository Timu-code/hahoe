// Bundled into the extension, like everything else it loads
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '../../assets/tokens.css';
import './panel.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
