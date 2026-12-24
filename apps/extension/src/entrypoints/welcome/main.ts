// The page is static but for its language. Bundled into the extension, like everything else it loads.
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '../../assets/tokens.css';
import './welcome.css';
import { OFFERED } from '@hahoe/texts';
import { translatePage } from '../../../../web/src/language';
import { languageReady, reopenInLanguage } from '../../lib/language';
import { WELCOME_IN_ENGLISH } from '../../lib/pages.en';

reopenInLanguage();
if (OFFERED) void languageReady.then(() => translatePage(WELCOME_IN_ENGLISH));
