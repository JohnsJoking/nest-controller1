export default async function handler(req, res) {
  const { authorization } = req.headers;
  const projectId = process.env.NEST_PROJECT_ID;
  const baseUrl = `https://smartdevicemanagement.googleapis.com/v1/enterprises/${projectId}`;

  if (req.method === 'GET') {
    // List devices
    const devicesRes = await fetch(`${baseUrl}/devices`, {
      headers: { Authorization: authorization },
    });
    const data = await devicesRes.json();
    return res.status(devicesRes.status).json(data);
  }

  if (req.method === 'POST') {
    const { deviceId, command, params: cmdParams } = req.body;
    const commandRes = await fetch(
      `${baseUrl}/devices/${deviceId}:executeCommand`,
      {
        method: 'POST',
        headers: {
          Authorization: authorization,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command, params: cmdParams }),
      }
    );
    const data = await commandRes.json();
    return res.status(commandRes.status).json(data);
  }

  res.status(405).json({ error: 'Method not allowed' });
}
