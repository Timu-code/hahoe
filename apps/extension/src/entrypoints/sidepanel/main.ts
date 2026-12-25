// Bundled into the extension, like everything else it loads
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '../../assets/tokens.css';
import './panel.css';
import { mount } from 'svelte';
import { translatePage } from '@hahoe/ui/language';
import { fillFrom } from '@hahoe/ui/motion';
import { languageReady } from '../../lib/language';
import App from './App.svelte';

fillFrom();
void languageReady.then(() => {
  translatePage({});
  mount(App, { target: document.getElementById('app')! });
});
