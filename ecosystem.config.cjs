// pm2 settings for your own server: pm2 start ecosystem.config.cjs
// Settings and keys go in .env next to this file (see .env.example), not here.
module.exports = {
  apps: [{
    name: 'ndoshta',
    script: 'server.js',
    cwd: __dirname,
    instances: 1, // one process: checks run in the background inside it
    exec_mode: 'fork',
    max_memory_restart: '600M',
    kill_timeout: 10000,
    env: { NODE_ENV: 'production', HOST: '127.0.0.1' }, // the port comes from .env (PORT, default 3000)
  }],
};
