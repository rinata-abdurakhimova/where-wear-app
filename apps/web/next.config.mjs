export default {
  agentRules: false,
  experimental: {
    // Live searches can verify several pages before returning the cards.
    proxyTimeout: 100_000
  },
  async rewrites() {
    const apiOrigin = new URL(process.env.WHERE_WEAR_API_ORIGIN ?? 'http://127.0.0.1:3000').origin;
    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};
