module.exports = {
  apps: [
    {
      name: 'dqp',
      script: 'server.js',
      interpreter: '/home/ubuntu/.nvm/versions/node/v22.24.0/bin/node',
      cwd: '/home/ubuntu/dqp',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: '3001',
        HOSTNAME: '127.0.0.1',
      },
      // Load production secrets from /home/ubuntu/dqp/.env.production on the VM (never committed).
      node_args: '--env-file-if-exists=.env.production',
    },
  ],
};
