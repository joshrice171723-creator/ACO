import {fileURLToPath} from 'node:url';
import {provisionAdvisoryRuntime} from '../server/advisory-runtime.js';
provisionAdvisoryRuntime(fileURLToPath(new URL('../',import.meta.url)));
console.log('Atlas employee advisory lane configured. Normal Atlas tools and subscription credentials were preserved.');
