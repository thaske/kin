const NODE_WIDTH = 170;
const NODE_HEIGHT = 62;
const GAP_X = 54;
const GAP_Y = 120;

function buildRelationshipMaps(data) {
  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const parentsOf = new Map();
  const childrenOf = new Map();
  const partnersOf = new Map();

  for (const person of data.people) {
    parentsOf.set(person.id, []);
    childrenOf.set(person.id, []);
    partnersOf.set(person.id, []);
  }

  for (const edge of data.parent_child) {
    parentsOf.get(edge.child_id)?.push(edge.parent_id);
    childrenOf.get(edge.parent_id)?.push(edge.child_id);
  }

  for (const partnership of data.partnerships) {
    partnersOf.get(partnership.person_a_id)?.push(partnership.person_b_id);
    partnersOf.get(partnership.person_b_id)?.push(partnership.person_a_id);
  }

  return { peopleById, parentsOf, childrenOf, partnersOf };
}

function propagateChildGenerations(generation, queue, childrenOf) {
  const maxSteps = Math.max(500, childrenOf.size * 10);
  let head = 0;
  let steps = 0;
  while (head < queue.length && steps++ < maxSteps) {
    const currentId = queue[head++];
    const nextGen = (generation.get(currentId) || 0) + 1;
    for (const childId of childrenOf.get(currentId) || []) {
      const existing = generation.get(childId);
      if (existing === undefined || existing < nextGen) {
        generation.set(childId, nextGen);
        queue.push(childId);
      }
    }
  }
}

function alignPartnerGenerations(generation, partnerships) {
  for (let pass = 0; pass < 3; pass++) {
    for (const { person_a_id: a, person_b_id: b } of partnerships) {
      const ga = generation.get(a);
      const gb = generation.get(b);
      if (ga == null && gb == null) continue;
      const aligned = Math.max(ga ?? gb, gb ?? ga);
      generation.set(a, aligned);
      generation.set(b, aligned);
    }
  }
}

function assignGenerations(data, { parentsOf, childrenOf }) {
  const generation = new Map();
  const roots = data.people
    .filter((p) => parentsOf.get(p.id).length === 0)
    .map((p) => p.id);

  for (const id of roots) generation.set(id, 0);

  propagateChildGenerations(generation, [...roots], childrenOf);
  alignPartnerGenerations(generation, data.partnerships);

  for (const person of data.people) {
    if (!generation.has(person.id)) generation.set(person.id, 0);
  }

  return generation;
}

function orderRowWithPartners(
  row,
  gen,
  generation,
  { peopleById, partnersOf },
) {
  row.sort(
    (a, b) =>
      (a.birth_date || "9999").localeCompare(b.birth_date || "9999") ||
      a.id - b.id,
  );

  const ordered = [];
  const placed = new Set();

  for (const person of row) {
    if (placed.has(person.id)) continue;
    ordered.push(person);
    placed.add(person.id);

    const partners = (partnersOf.get(person.id) || []).filter(
      (id) =>
        !placed.has(id) && generation.get(id) === gen && peopleById.has(id),
    );
    for (const partnerId of partners) {
      ordered.push(peopleById.get(partnerId));
      placed.add(partnerId);
    }
  }

  return ordered;
}

function layoutGenerations(data, generation, maps) {
  const rows = new Map();
  for (const person of data.people) {
    const g = generation.get(person.id);
    if (!rows.has(g)) rows.set(g, []);
    rows.get(g).push(person);
  }

  const positions = new Map();
  const sortedGens = Array.from(rows.keys()).sort((a, b) => a - b);

  for (const g of sortedGens) {
    const ordered = orderRowWithPartners(rows.get(g), g, generation, maps);
    const totalWidth =
      ordered.length * NODE_WIDTH + (ordered.length - 1) * GAP_X;
    const startX = -totalWidth / 2;

    ordered.forEach((person, index) => {
      positions.set(person.id, {
        x: startX + index * (NODE_WIDTH + GAP_X) + NODE_WIDTH / 2,
        y: g * (NODE_HEIGHT + GAP_Y) + 60,
      });
    });
  }

  return positions;
}

function drawParentChildEdges(root, edges, positions) {
  const pcGroup = root.append("g");
  for (const edge of edges) {
    const parentPos = positions.get(edge.parent_id);
    const childPos = positions.get(edge.child_id);
    if (!parentPos || !childPos) continue;

    const midY =
      (parentPos.y + NODE_HEIGHT / 2 + childPos.y - NODE_HEIGHT / 2) / 2;
    const path = `M ${parentPos.x} ${parentPos.y + NODE_HEIGHT / 2} C ${parentPos.x} ${midY}, ${childPos.x} ${midY}, ${childPos.x} ${childPos.y - NODE_HEIGHT / 2}`;

    pcGroup
      .append("path")
      .attr("d", path)
      .attr("fill", "none")
      .attr("stroke", edge.type === "biological" ? "#64748b" : "#94a3b8")
      .attr("stroke-width", 2)
      .attr("stroke-dasharray", edge.type === "biological" ? null : "6,4");
  }
}

function drawPartnershipEdges(root, partnerships, positions) {
  const partnerGroup = root.append("g");
  for (const partnership of partnerships) {
    const posA = positions.get(partnership.person_a_id);
    const posB = positions.get(partnership.person_b_id);
    if (!posA || !posB) continue;

    const left = posA.x < posB.x ? posA : posB;
    const right = posA.x < posB.x ? posB : posA;
    partnerGroup
      .append("line")
      .attr("x1", left.x + NODE_WIDTH / 2)
      .attr("y1", left.y)
      .attr("x2", right.x - NODE_WIDTH / 2)
      .attr("y2", right.y)
      .attr("stroke", "#ec4899")
      .attr("stroke-width", 2.5)
      .attr("stroke-dasharray", partnership.type === "married" ? null : "5,4");
  }
}

function drawPersonNodes(root, people, positions) {
  const nodes = root
    .append("g")
    .selectAll("g")
    .data(people)
    .enter()
    .append("g")
    .attr("transform", (person) => {
      const pos = positions.get(person.id);
      return `translate(${pos.x - NODE_WIDTH / 2}, ${pos.y - NODE_HEIGHT / 2})`;
    })
    .style("cursor", "pointer")
    .on("click", (_event, person) => {
      window.location.href = `/people/${person.id}`;
    });

  nodes
    .append("rect")
    .attr("width", NODE_WIDTH)
    .attr("height", NODE_HEIGHT)
    .attr("rx", 10)
    .attr("fill", "#ffffff")
    .attr("stroke", "#3b82f6")
    .attr("stroke-width", 1.75);

  nodes
    .append("text")
    .attr("x", NODE_WIDTH / 2)
    .attr("y", 26)
    .attr("text-anchor", "middle")
    .attr("font-size", "13px")
    .attr("font-weight", "700")
    .attr("fill", "#0f172a")
    .text((p) => [p.first_name, p.last_name].filter(Boolean).join(" "));

  nodes
    .append("text")
    .attr("x", NODE_WIDTH / 2)
    .attr("y", 46)
    .attr("text-anchor", "middle")
    .attr("font-size", "11px")
    .attr("fill", "#64748b")
    .text((p) => {
      const birth = p.birth_date || "?";
      return p.death_date ? `${birth} – ${p.death_date}` : `b. ${birth}`;
    });
}

function bindZoomControls(svg, zoom, fitToView) {
  document.getElementById("btn-zoom-in")?.addEventListener("click", () => {
    svg.transition().duration(200).call(zoom.scaleBy, 1.25);
  });
  document.getElementById("btn-zoom-out")?.addEventListener("click", () => {
    svg.transition().duration(200).call(zoom.scaleBy, 0.8);
  });
  document.getElementById("btn-reset")?.addEventListener("click", fitToView);
}

function renderSvgTree(container, data, positions) {
  const width = container.clientWidth || 800;
  const height = container.clientHeight || 520;

  const svg = d3
    .select(container)
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .style("cursor", "grab");

  const root = svg.append("g");
  const zoom = d3
    .zoom()
    .scaleExtent([0.3, 2.5])
    .on("zoom", (event) => root.attr("transform", event.transform));

  svg.call(zoom);

  drawParentChildEdges(root, data.parent_child, positions);
  drawPartnershipEdges(root, data.partnerships, positions);
  drawPersonNodes(root, data.people, positions);

  function fitToView() {
    const bounds = root.node().getBBox();
    if (!bounds.width || !bounds.height) return;
    const pad = 40;
    const scale = Math.min(
      1.1,
      (width - pad * 2) / bounds.width,
      (height - pad * 2) / bounds.height,
    );
    const tx = width / 2 - (bounds.x + bounds.width / 2) * scale;
    const ty = height / 2 - (bounds.y + bounds.height / 2) * scale;
    svg
      .transition()
      .duration(300)
      .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  }

  fitToView();
  bindZoomControls(svg, zoom, fitToView);
}

(async function initFamilyTree() {
  const container = document.getElementById("tree-container");
  if (!container) return;

  const response = await fetch("/api/tree");
  const data = await response.json();

  if (!data.people || data.people.length === 0) {
    container.innerHTML =
      '<p style="padding: 2rem; color: #666;">No people in the tree yet. Add some on the <a href="/people">People</a> page.</p>';
    return;
  }

  const maps = buildRelationshipMaps(data);
  const generation = assignGenerations(data, maps);
  const positions = layoutGenerations(data, generation, maps);
  renderSvgTree(container, data, positions);
})();
