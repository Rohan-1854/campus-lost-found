import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      MONGO_URI: process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/campus_lost_found_test',
      VISION_CLIP: 'off',
      UPLOAD_DIR: 'uploads-test',
      JWT_SECRET: 'test-secret',
      ENCRYPTION_KEY: 'dGVzdC1vbmx5LTMyLWJ5dGUta2V5LWZvci10ZXN0cyE=',
    },
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
