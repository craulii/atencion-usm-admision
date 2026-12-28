import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { leerEntorno } from './src/lib/entorno.js';

// En local no existe el servidor de Vercel: esto atiende /api/usuarios con el mismo código.
const apiLocal = {
  name: 'api-local',
  configureServer(servidor) {
    servidor.middlewares.use('/api/usuarios', async (req, res) => {
      const partes = []; for await (const p of req) partes.push(p);
      const { POST } = await servidor.ssrLoadModule('/api/usuarios.js');
      const r = await POST(new Request('http://local/api/usuarios', { method: 'POST', body: Buffer.concat(partes),
        headers: { authorization: req.headers.authorization || '', 'content-type': 'application/json' } }));
      res.statusCode = r.status; res.setHeader('content-type', 'application/json'); res.end(await r.text());
    });
  },
};

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ['VITE_', 'SUPABASE_']));
  const { url, publica } = leerEntorno(process.env);
  return {
    base: './',
    plugins: [react(), apiLocal],
    // Al navegador solo llegan la dirección y la llave pública.
    define: { __SUPABASE_URL__: JSON.stringify(url), __SUPABASE_LLAVE__: JSON.stringify(publica) },
    optimizeDeps: { exclude: ['@electric-sql/pglite'] },
    build: { target: 'es2022' },
  };
});
