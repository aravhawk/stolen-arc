import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

// Cut the first-run capture at the catch, the open flight and the gun pass.
// Use the game's title screen as the end card. All timings are in 60 Hz frames.
const [, , source, title, output] = process.argv
assert.ok(source && title && output, 'Supply the chapter capture, title PNG and a new .mp4 destination')
const shots = [[21, 270], [168, 390], [191, 480]]
const card = 138
const frames = shots.reduce((n, [, length]) => n + length, card)
assert.ok(frames >= 15 * 60 && frames <= 30 * 60, 'Trailer must run 15–30 seconds')
const graph = shots.flatMap(([, length], i) => [
  `[${i}:v]fps=60,trim=end_frame=${length},setpts=N/(60*TB),scale=1920:1200,crop=1920:1080,setsar=1,format=yuv420p[v${i}]`,
  `[${i}:a]aresample=48000,atrim=end_sample=${length * 800},asetpts=N/SR/TB,afade=t=in:d=0.08,afade=t=out:st=${length / 60 - 0.2}:d=0.2[a${i}]`,
])
graph.push(
  `[3:v]trim=end_frame=${card},setpts=N/(60*TB),setsar=1,format=yuv420p[v3]`,
  '[v0][v1][v2][v3]concat=n=4:v=1:a=0,fps=60[v]',
  `[a0][a1][a2]concat=n=3:v=0:a=1,apad=whole_len=${frames * 800}[a]`,
)
execFileSync(
  'ffmpeg',
  [
    ...'-hide_banner -nostdin -loglevel error -n'.split(' '),
    ...shots.flatMap(([start, length]) => ['-threads', '3', '-ss', String(start), '-t', String(length / 60 + 0.2), '-i', source]),
    '-loop', '1', '-framerate', '60', '-t', String(card / 60), '-i', title,
    '-filter_complex_threads', '3', '-filter_complex', graph.join(';'),
    ...'-map [v] -map [a] -map_metadata -1 -movflags +faststart'.split(' '),
    ...'-c:v libx264 -threads 5 -preset veryfast -crf 16 -maxrate 13500k -bufsize 24M'.split(' '),
    ...'-profile:v high -level:v 4.2 -pix_fmt yuv420p -g 120'.split(' '),
    ...'-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv'.split(' '),
    '-c:a', 'aac', '-b:a', '224k', output,
  ],
  { stdio: 'inherit' },
)

const { streams, format } = JSON.parse(
  execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels,duration:format=size',
    '-of',
    'json',
    output,
  ]),
)
const [video, mix] = streams
assert.equal(video.codec_name, 'h264')
assert.equal(video.width, 1920)
assert.equal(video.height, 1080)
assert.equal(video.r_frame_rate, '60/1')
assert.equal(Number(video.nb_frames), frames)
assert.equal(mix.codec_name, 'aac')
assert.equal(mix.sample_rate, '48000')
assert.equal(mix.channels, 2)
assert.ok(Math.abs(video.duration - mix.duration) < 1 / 60)
assert.ok(Number(format.size) < 50_000_000, 'Trailer exceeds the 50 MB upload budget')
console.log(streams, format)
