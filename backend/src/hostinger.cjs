
import('./server.js')
  .catch((error) => {
    console.error('Hostinger startup failed:', error);
    process.exit(1);
  });
