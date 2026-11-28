import { BookOpen, Box, DoorClosed, Flashlight, KeyRound, Package, Shirt, Sparkles } from 'lucide-react'
import { iconKindForId } from './helpers'

export default function ItemIcon({ id, className = 'h-3.5 w-3.5' }: { id: string; className?: string }) {
  switch (iconKindForId(id)) {
    case 'flashlight':
      return <Flashlight className={className} />
    case 'key':
      return <KeyRound className={className} />
    case 'book':
      return <BookOpen className={className} />
    case 'door':
      return <DoorClosed className={className} />
    case 'coat':
      return <Shirt className={className} />
    case 'chest':
      return <Box className={className} />
    case 'sparkles':
      return <Sparkles className={className} />
    default:
      return <Package className={className} />
  }
}
