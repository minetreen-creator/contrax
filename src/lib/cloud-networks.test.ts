import { expect, test } from "bun:test";
import { cidrRange, cloudNetworkOf, cloudSignalLabel, ipv4ToInt, parseAmazonRanges, parseGoogleCloudRanges } from "./cloud-networks";

test("addresses and blocks", () => {
  expect(ipv4ToInt("0.0.0.1")).toBe(1);
  expect(ipv4ToInt("255.255.255.255")).toBe(4294967295);
  expect(ipv4ToInt("300.1.1.1")).toBeNull();
  expect(ipv4ToInt("2600:1f18::1")).toBeNull();
  expect(ipv4ToInt(null)).toBeNull();
  expect(cidrRange("10.0.0.0/8")).toEqual([ipv4ToInt("10.0.0.0")!, ipv4ToInt("10.255.255.255")!]);
  expect(cidrRange("192.0.2.77/24")).toEqual([ipv4ToInt("192.0.2.0")!, ipv4ToInt("192.0.2.255")!]);
  expect(cidrRange("0.0.0.0/0")).toBeNull();
  expect(cidrRange("nonsense")).toBeNull();
});

test("reads the two published formats and keeps only customer-server blocks", () => {
  const amazon = parseAmazonRanges({ prefixes: [
    { ip_prefix: "192.0.2.0/24", service: "EC2" },
    { ip_prefix: "198.51.100.0/24", service: "CLOUDFRONT" },
    { ip_prefix: "bad", service: "EC2" },
  ] });
  expect(amazon.length).toBe(1);
  const google = parseGoogleCloudRanges({ prefixes: [{ ipv4Prefix: "203.0.113.0/24" }, { ipv6Prefix: "2600:1900::/35" }] });
  expect(google.length).toBe(1);
  const lists = [{ name: "Amazon cloud servers", ranges: amazon }, { name: "Google cloud servers", ranges: google }];
  expect(cloudNetworkOf("192.0.2.200", lists)).toBe("Amazon cloud servers");
  expect(cloudNetworkOf("203.0.113.9", lists)).toBe("Google cloud servers");
  expect(cloudNetworkOf("198.51.100.5", lists)).toBeNull();
  expect(cloudNetworkOf("8.8.8.8", lists)).toBeNull();
  expect(cloudNetworkOf("", lists)).toBeNull();
  expect(parseAmazonRanges(null)).toEqual([]);
  expect(parseGoogleCloudRanges({})).toEqual([]);
});

test("the trail line names the provider", () => {
  expect(cloudSignalLabel("Amazon cloud servers")).toContain("Amazon cloud servers");
});
