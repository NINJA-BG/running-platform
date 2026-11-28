// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseGpx, parseTcx, summarize } from "@/lib/activity-file";

const gpx = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
<trk><name>Morning Run</name><type>running</type><trkseg>
<trkpt lat="13.7000" lon="100.5000"><ele>5</ele><time>2026-11-28T23:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
<trkpt lat="13.7090" lon="100.5000"><ele>7</ele><time>2026-11-28T23:05:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
</trkseg></trk></gpx>`;
const tcx = `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Running"><Lap><Track>
<Trackpoint><Time>2026-11-28T23:00:00Z</Time><Position><LatitudeDegrees>13.7</LatitudeDegrees><LongitudeDegrees>100.5</LongitudeDegrees></Position><AltitudeMeters>5</AltitudeMeters><HeartRateBpm><Value>130</Value></HeartRateBpm></Trackpoint>
<Trackpoint><Time>2026-11-28T23:01:00Z</Time></Trackpoint>
<Trackpoint><Time>2026-11-28T23:05:00Z</Time><Position><LatitudeDegrees>13.709</LatitudeDegrees><LongitudeDegrees>100.5</LongitudeDegrees></Position></Trackpoint>
</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;

describe("activity files", () => {
  it("reads GPX with heart rate and elevation", () => {
    const a = parseGpx(gpx);
    expect(a.points).toHaveLength(2);
    expect(a.points[1]).toMatchObject({ hr: 150, alt: 7 });
    expect(a.sport).toBe("run");
    const s = summarize(a.points);
    expect(Math.round(s.distanceM)).toBeGreaterThan(990);
    expect(s.seconds).toBe(300);
  });
  it("reads TCX and skips points without a position", () => {
    const a = parseTcx(tcx);
    expect(a.points).toHaveLength(2);
    expect(a.points[0].hr).toBe(130);
  });
});
