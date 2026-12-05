import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const localPreviewNames = ['family-tree-explorer', 'community-milestones', 'match-journey'];

function availableLocalPreviews() {
  return Object.fromEntries(localPreviewNames.flatMap((name) => {
    const relativePath = `local-landing-previews/${name}.webp`;
    return existsSync(new URL(`./${relativePath}`, import.meta.url)) ? [[name, `/${relativePath}`]] : [];
  }));
}

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  define: {
    // The developer's sample images are stored outside public/ and never bundled.
    __LOCAL_LANDING_PREVIEWS__: JSON.stringify(command === 'serve' && !isPreview ? availableLocalPreviews() : {}),
  },
}));
