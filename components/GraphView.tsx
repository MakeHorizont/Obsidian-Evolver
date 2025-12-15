
import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { VaultState, GraphNode, GraphLink, FileNode } from '../types';

interface GraphViewProps {
  vault: VaultState;
  onNodeClick: (path: string) => void;
}

const GraphView: React.FC<GraphViewProps> = ({ vault, onNodeClick }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!vault.files || !svgRef.current || !wrapperRef.current) return;

    // 1. Process Data for Graph
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    
    // Explicitly cast to ensure correct typing
    const files = Object.values(vault.files) as FileNode[];

    // Create Nodes
    files.forEach((file) => {
      if (file.type === 'file') { // Only map files
        nodes.push({ id: file.path, group: 1, val: 1 });
      }
    });

    // Create a Set of node IDs for O(1) verification
    const nodeIds = new Set(nodes.map(n => n.id));

    // Create Links (Scan content for [[wikilinks]])
    files.forEach((file) => {
      if (file.type === 'file' && file.content) {
        // Regex for [[link]] or [[link|alias]]
        const regex = /\[\[(.*?)(?:\|.*?)?\]\]/g;
        let match;
        while ((match = regex.exec(file.content)) !== null) {
          const targetName = match[1];
          // Simple resolution: find file ending with this name or exact path
          const targetFile = files.find(
            (f) => f.name === targetName || f.name === targetName + '.md' || f.path === targetName
          );
          
          // CRITICAL FIX: Ensure target exists, is a file, and is actually in the nodes list
          if (targetFile && targetFile.type === 'file') {
            if (nodeIds.has(file.path) && nodeIds.has(targetFile.path)) {
              links.push({ source: file.path, target: targetFile.path });
            }
          }
        }
      }
    });

    // 2. Setup D3
    const width = wrapperRef.current.clientWidth;
    const height = wrapperRef.current.clientHeight;

    // Clear previous
    d3.select(svgRef.current).selectAll("*").remove();

    const svg = d3.select(svgRef.current)
      .attr("viewBox", [0, 0, width, height])
      .style("background-color", "#111827"); // Tailwind gray-900

    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id((d: any) => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-200))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide().radius(20));

    const link = svg.append("g")
      .attr("stroke", "#4b5563")
      .attr("stroke-opacity", 0.6)
      .selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke-width", 1);

    const node = svg.append("g")
      .attr("stroke", "#fff")
      .attr("stroke-width", 1.5)
      .selectAll("circle")
      .data(nodes)
      .join("circle")
      .attr("r", 5)
      .attr("fill", "#818cf8") // Indigo-400
      .call(drag(simulation) as any)
      .on("click", (event, d) => onNodeClick(d.id));

    const label = svg.append("g")
      .selectAll("text")
      .data(nodes)
      .join("text")
      .text(d => d.id.split('/').pop() || d.id)
      .attr("x", 8)
      .attr("y", 3)
      .style("font-size", "10px")
      .style("fill", "#d1d5db")
      .style("pointer-events", "none");

    simulation.on("tick", () => {
      link
        .attr("x1", (d: any) => d.source.x)
        .attr("y1", (d: any) => d.source.y)
        .attr("x2", (d: any) => d.target.x)
        .attr("y2", (d: any) => d.target.y);

      node
        .attr("cx", (d: any) => d.x)
        .attr("cy", (d: any) => d.y);
        
      label
        .attr("x", (d: any) => d.x + 8)
        .attr("y", (d: any) => d.y + 3);
    });

    function drag(simulation: d3.Simulation<GraphNode, undefined>) {
      function dragstarted(event: any) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
      }
      
      function dragged(event: any) {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
      }
      
      function dragended(event: any) {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
      }
      
      return d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended);
    }

    // Cleanup
    return () => {
      simulation.stop();
    };
  }, [vault]); // Re-run when vault changes

  return (
    <div ref={wrapperRef} className="w-full h-full overflow-hidden border border-gray-700 rounded bg-gray-900 shadow-inner">
      <svg ref={svgRef} className="w-full h-full"></svg>
    </div>
  );
};

export default GraphView;
