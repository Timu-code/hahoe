// The options page (Chrome's extension menu, then Options): the side panel's settings in a tab of their own
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '../../assets/tokens.css';
import '../sidepanel/panel.css';
import './options.css';
import { OFFERED } from '@hahoe/texts';
import { mount } from 'svelte';
import { translatePage } from '../../../../web/src/language';
import { fillFrom } from '../../../../web/src/motion';
import Settings from '../../components/Settings.svelte';
import ThemeButton from '../../components/ThemeButton.svelte';
import { languageReady, reopenInLanguage } from '../../lib/language';
import { OPTIONS_IN_ENGLISH } from '../../lib/pages.en';

fillFrom();
reopenInLanguage();
void languageReady.then(() => {
  if (OFFERED) translatePage(OPTIONS_IN_ENGLISH);
  mount(Settings, { target: document.getElementById('settings')!, props: { level: 2 } });
  mount(ThemeButton, { target: document.getElementById('theme')! });
});
