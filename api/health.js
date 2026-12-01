export default function handler(req, res) {
  res.status(200).json({ ok: true, service: '33bayan-api', time: new Date().toISOString() });
}
