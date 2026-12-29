import {assets,securityHeaders} from '../dist/server/demo-assets.js';
import {createDemoHandler} from './demo-handler.js';
export default createDemoHandler(assets,securityHeaders);
