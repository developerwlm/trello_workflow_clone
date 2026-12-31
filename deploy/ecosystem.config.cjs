module.exports = {
  apps: [
    {
      name: 'taskboard-api',
      cwd: '/var/www/taskboard/server',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      out_file: '/var/log/taskboard/api-out.log',
      error_file: '/var/log/taskboard/api-error.log',
      merge_logs: true,
      time: true,
    },
  ],
};
