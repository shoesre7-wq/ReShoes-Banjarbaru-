import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'lucide-react', 'qrcode.react', 'firebase/app', 'firebase/auth'],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
    allowedHosts: true,
    warmup: {
      clientFiles: [
        './src/main.tsx',
        './src/App.tsx',
        './src/store/ReShoesContext.tsx',
        './src/components/AppShell.tsx',
        './src/screens/AuthScreen.tsx',
        './src/screens/DashboardScreen.tsx',
        './src/screens/ProductionQueueScreen.tsx',
      ],
    },
  },
});
