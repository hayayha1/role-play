import type { Emotion, NpcDef } from '../../../server/types'
import CharacterInfoCard from './CharacterInfoCard'

interface Props {
  worldId: string
  npc: NpcDef | undefined
  emotion: Emotion
  affinity: number
  spokenText: string
  sceneLabel: string
}

export default function CharacterScene({ npc, emotion, affinity, spokenText, sceneLabel }: Props) {
  return (
    <section className="vn-character-stage relative min-h-0 min-w-0 flex-1" aria-label="角色台词">
      {npc && (
        <div className="vn-scene-dialogue">
          <CharacterInfoCard npc={npc} emotion={emotion} affinity={affinity} spokenText={spokenText} sceneLabel={sceneLabel} />
        </div>
      )}
    </section>
  )
}
