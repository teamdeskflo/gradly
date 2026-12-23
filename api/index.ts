process.env.GRADLY_NO_LISTEN = '1';

import { createGradlyServer } from '../server.ts';

const app = createGradlyServer();

export default app;
