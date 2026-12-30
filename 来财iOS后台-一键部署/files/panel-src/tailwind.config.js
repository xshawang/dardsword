export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#07070a',
        ink2: '#0b0b10',
        card: '#111117',
        gold: '#e6bd6b',
        seal: '#d92b3a',
        seal2: '#f04455',
        txt: '#e9e6df',
        muted: '#8b8794',
        dim: '#5d5a66',
      },
      boxShadow: {
        glow: '0 0 32px -8px rgba(230,189,107,.35)',
      },
    },
  },
  plugins: [],
};
