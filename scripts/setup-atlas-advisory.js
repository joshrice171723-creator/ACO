import {fileURLToPath} from 'node:url';
import {provisionAdvisoryRuntime} from '../server/advisory-runtime.js';
provisionAdvisoryRuntime(fileURLToPath(new URL('../',import.meta.url)));
console.log('CEO employee advisory lane configured. Normal CEO tools and subscription credentials were preserved.');
