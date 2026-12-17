const API_URL = (process.env.API_URL || "http://localhost:3001").replace(/\/+$/, "");

async function postJson(path, body) {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  console.log(`Testing DynamoDB ConditionExpression race protection against ${API_URL}...`);

  // 1. Reset demo dataset so Sector 15 Express Bundle has exactly 5 blankets
  const seedRes = await postJson("/seed", {});
  if (seedRes.status !== 200) {
    throw new Error(`POST /seed failed (${seedRes.status}): ${JSON.stringify(seedRes.data)}`);
  }
  console.log("[1/3] Demo dataset reset. Sector 15 Express Bundle has 5 blankets.");

  // 2. Fire two simultaneous claims for all 5 blankets
  const payloadA = {
    pointId: "cp-sector-15-express",
    shelterId: "sh-civil-hospital",
    volunteerName: "Kabir Mehta (Runner A)",
    qty: 5,
  };
  const payloadB = {
    pointId: "cp-sector-15-express",
    shelterId: "sh-isbt-rain-basera",
    volunteerName: "Ananya Gupta (Runner B)",
    qty: 5,
  };

  console.log("[2/3] Firing two simultaneous POST /claims requests via Promise.all()...");
  const [resA, resB] = await Promise.all([
    postJson("/claims", payloadA),
    postJson("/claims", payloadB),
  ]);

  console.log("  -> Runner A response:", resA.status, JSON.stringify(resA.data));
  console.log("  -> Runner B response:", resB.status, JSON.stringify(resB.data));

  const statuses = [resA.status, resB.status].sort((a, b) => a - b);
  if (statuses[0] !== 201 || statuses[1] !== 409) {
    throw new Error(`Expected one 201 and one 409, got [${statuses.join(", ")}]`);
  }

  const conflictRes = resA.status === 409 ? resA : resB;
  if (
    conflictRes.data?.error !== "CONFLICT" ||
    conflictRes.data?.remainingQty !== 0
  ) {
    throw new Error(`Unexpected 409 payload: ${JSON.stringify(conflictRes.data)}`);
  }

  // 3. Verify final stock via GET /overview
  const overviewRes = await fetch(`${API_URL}/overview`);
  const overview = await overviewRes.json();
  const hub = overview.collectionPoints?.find((p) => p.pointId === "cp-sector-15-express");
  console.log(
    `[3/3] Verified cp-sector-15-express availableQty = ${hub?.availableQty} (expected 0).`
  );

  if (hub?.availableQty !== 0) {
    throw new Error(`Expected availableQty === 0, got ${hub?.availableQty}`);
  }

  console.log("PASS: Double-claim race condition prevented atomically by DynamoDB.");
}

main().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
