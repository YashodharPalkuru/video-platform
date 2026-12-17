import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayRange, fetchInsights, insightsStale, weightedAvgPct} from '../src/youtube/insights';

test('fetchInsights: views per day filled with zeros up to the last day YouTube reported, watch numbers per video', async () => {
  const qs: any[] = [];
  const report = async (q: any) => {
    qs.push(q);
    if (q.dimensions[0] === 'day') return [{day: '2026-12-14', views: 3, estimatedMinutesWatched: 4.5, subscribersGained: 1}, {day: '2026-12-16', views: 10, estimatedMinutesWatched: 12, subscribersGained: 0}];
    return [{video: 'a', views: 12, estimatedMinutesWatched: 15, averageViewPercentage: 40, averageViewDuration: 120}, {video: 'b', views: 1, estimatedMinutesWatched: 1, averageViewPercentage: 90, averageViewDuration: 30}];
  };
  const i = await fetchInsights({report, channelDetails: async () => ({subscribers: 7})}, ['a', 'b', 'c'], '2026-12-14', new Date('2026-12-17T20:00:00Z'));
  assert.equal(qs[0].filters, 'video==a,b,c');
  assert.equal(qs[0].endDate, '2026-12-17');
  assert.equal(i.through, '2026-12-16');
  assert.deepEqual(i.days.map((d) => [d.day, d.views]), [['2026-12-14', 3], ['2026-12-15', 0], ['2026-12-16', 10]]);
  assert.deepEqual(i.videos.c, {views: 0, minutes: 0}, 'a video with no data yet is still listed, so the cache is not stale for it');
  assert.equal(i.subscribers, 7);
  assert.equal(weightedAvgPct(i.videos), 44, '40% on 12 views and 90% on 1 view');
  assert.equal(insightsStale(i, ['a', 'b'], new Date('2026-12-17T21:00:00Z')), false);
  assert.equal(insightsStale(i, ['a', 'd'], new Date('2026-12-17T21:00:00Z')), true, 'a new upload');
  assert.equal(insightsStale(i, ['a'], new Date('2026-12-18T03:00:00Z')), true, 'older than 6 hours');
  assert.equal(dayRange('2026-12-30', '2027-01-02').length, 4);
});
