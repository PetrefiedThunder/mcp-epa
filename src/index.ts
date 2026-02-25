#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "mcp-epa", version: "1.0.0" });

async function epa(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`EPA API ${res.status}: ${await res.text()}`);
  return res.json();
}

server.tool("search_facilities", "Search EPA ECHO regulated facilities", {
  query: z.string().optional().describe("Facility name search"),
  state: z.string().optional().describe("Two-letter state code"),
  zip: z.string().optional().describe("ZIP code"),
  program: z.enum(["CWA", "CAA", "RCRA", "SDWA", "ALL"]).default("ALL").describe("Environmental program"),
  violations_only: z.boolean().default(false).describe("Only return facilities with violations"),
  limit: z.number().default(10),
}, async ({ query, state, zip, program, violations_only, limit }) => {
  const params = new URLSearchParams({ output: "JSON", p_fn: query || "", p_rows: String(limit) });
  if (state) params.set("p_st", state);
  if (zip) params.set("p_zip", zip);
  if (program !== "ALL") params.set("p_med", program);
  if (violations_only) params.set("p_qiv", "Y");
  const data = await epa(`https://echodata.epa.gov/echo/dfr_rest_services.get_facilities?${params}`);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("facility_detail", "Get detailed EPA compliance info for a facility", {
  registry_id: z.string().describe("EPA Registry ID"),
}, async ({ registry_id }) => {
  const data = await epa(`https://echodata.epa.gov/echo/dfr_rest_services.get_dfr?output=JSON&p_id=${registry_id}`);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("air_quality", "Get current air quality index (AQI) from AirNow", {
  zip: z.string().optional().describe("ZIP code"),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  distance: z.number().default(25).describe("Search radius in miles"),
}, async ({ zip, latitude, longitude, distance }) => {
  const key = process.env.AIRNOW_API_KEY;
  if (!key) throw new Error("AIRNOW_API_KEY required");
  const params = new URLSearchParams({ format: "application/json", API_KEY: key, distance: String(distance) });
  let url: string;
  if (zip) {
    url = `https://www.airnowapi.org/aq/observation/zipCode/current/?${params}&zipCode=${zip}`;
  } else if (latitude && longitude) {
    url = `https://www.airnowapi.org/aq/observation/latLong/current/?${params}&latitude=${latitude}&longitude=${longitude}`;
  } else throw new Error("Provide zip or latitude+longitude");
  const data = await epa(url);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("toxic_releases", "Search EPA Toxics Release Inventory (TRI)", {
  facility_name: z.string().optional(),
  state: z.string().optional().describe("Two-letter state code"),
  chemical: z.string().optional().describe("Chemical name"),
  year: z.string().optional().describe("Reporting year"),
  zip: z.string().optional(),
  limit: z.number().default(10),
}, async ({ facility_name, state, chemical, year, zip, limit }) => {
  const params = new URLSearchParams({ output: "JSON", p_rows: String(limit) });
  if (facility_name) params.set("p_fn", facility_name);
  if (state) params.set("p_st", state);
  if (chemical) params.set("p_che", chemical);
  if (year) params.set("p_rpt_year", year);
  if (zip) params.set("p_zip", zip);
  const data = await epa(`https://echodata.epa.gov/echo/tri_rest_services.get_facilities?${params}`);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
