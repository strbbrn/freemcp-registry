import { errorPage } from '../lib/error-page.js';
import { head } from '../lib/http.js';

// Pages serves this asset at a clean URL. Direct requests still need a 404.
export const onRequestGet = context => errorPage(context, 'page');
export const onRequestHead = head(onRequestGet);
