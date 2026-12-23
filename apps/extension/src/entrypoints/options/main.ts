// The options page (Chrome's extension menu, then Options): the side panel's settings in a tab of their own
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '../../assets/tokens.css';
import '../sidepanel/panel.css';
import './options.css';
import { mount } from 'svelte';
import { fillFrom } from '../../../../web/src/motion';
import Settings from '../../components/Settings.svelte';
import ThemeButton from '../../components/ThemeButton.svelte';

fillFrom();
mount(Settings, { target: document.getElementById('settings')!, props: { level: 2 } });
mount(ThemeButton, { target: document.getElementById('theme')! });
