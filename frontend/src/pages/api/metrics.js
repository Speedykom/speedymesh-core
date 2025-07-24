import client from 'prom-client';

if (!client.register.getMetricsAsArray().length) {
  client.collectDefaultMetrics();
}

export default async function handler(req, res) {
  try {
    const metrics = await client.register.metrics();
    res.setHeader('Content-Type', client.register.contentType);
    res.end(metrics);
  } catch (err) {
    res.status(500).end(err.message);
  }
}
