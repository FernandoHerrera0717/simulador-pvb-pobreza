/** Ruta a un archivo de public/data respetando el `base` de Vite (GitHub Pages). */
export const dataUrl = (file: string): string => `${import.meta.env.BASE_URL}data/${file}`;
