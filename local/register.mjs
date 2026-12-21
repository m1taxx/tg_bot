import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sdkUrl = pathToFileURL(resolve(__dirname, 'sdk_runtime.mjs')).href;

// Redirect bare 'sdk' and 'sdk/db' imports to local/sdk_runtime.mjs
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'sdk' || specifier === 'sdk/db') {
      return { url: sdkUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
