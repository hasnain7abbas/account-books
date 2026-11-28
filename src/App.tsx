import { useEffect } from 'react'
import { useRoute } from './app/router'
import { ArchivedScreen } from './screens/ArchivedScreen'
import { BackupScreen } from './screens/BackupScreen'
import { BookScreen } from './screens/BookScreen'
import { HomeScreen } from './screens/HomeScreen'

export default function App() {
  const route = useRoute()
  const screenKey = route.name === 'book' ? `book:${route.bookId}` : route.name

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [screenKey])

  switch (route.name) {
    case 'book':
      return <BookScreen key={route.bookId} bookId={route.bookId} entryId={route.entryId} focusEntry={route.focusEntry} />
    case 'archived':
      return <ArchivedScreen />
    case 'backup':
      return <BackupScreen />
    default:
      return <HomeScreen />
  }
}
