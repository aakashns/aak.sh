// A seekable input lets FFmpeg read MP4s whose index follows the video data.
import { BunServices } from '@effect/platform-bun'
import { Effect, FileSystem } from 'effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'

export const firstFrame = Effect.fn('firstFrame')(
  function* (file: File) {
    let fs = yield* FileSystem.FileSystem
    let dir = yield* fs.makeTempDirectoryScoped()
    let input = dir + '/video'
    let output = dir + '/poster.jpg'
    yield* fs.writeFile(input, new Uint8Array(yield* Effect.promise(() => file.arrayBuffer())))
    let spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    let code = yield* spawner.exitCode(
      ChildProcess.make('ffmpeg', [
        '-nostdin',
        '-loglevel',
        'quiet',
        '-protocol_whitelist',
        'file',
        '-format_whitelist',
        'mov,matroska,webm,avi,mpeg,mpegts,flv,ogg,asf',
        '-threads',
        '2',
        '-i',
        input,
        '-map',
        '0:V:0',
        '-frames:v',
        '1',
        '-vf',
        'scale=min(1600\\,iw):min(1600\\,ih):force_original_aspect_ratio=decrease',
        '-q:v',
        '2',
        output,
      ]),
    )
    if (code !== 0) return undefined
    let data = yield* fs.readFile(output)
    return new File([Uint8Array.from(data)], 'poster.jpg', { type: 'image/jpeg' })
  },
  Effect.scoped,
  Effect.timeout('15 seconds'),
  Effect.orElseSucceed(() => undefined),
  Effect.provide(BunServices.layer),
)
