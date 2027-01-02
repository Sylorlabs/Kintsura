// Keep prior measurements separate from newly compiled modules.
import {resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

if (!process.env.WIND_LAB) throw Error('Set WIND_LAB to the directory created by wind-builder.');
export const output = pathToFileURL(resolve(process.env.WIND_LAB) + sep);
