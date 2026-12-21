export default function App() {
  const { electron, node } = window.api.versions

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Hello from AHK Canvas 👋</h1>
      <p>Step 1 works: Electron + React + TypeScript + Vite.</p>
      <p style={{ color: '#666', fontSize: 14 }}>
        Electron {electron} · Node {node}
      </p>
    </main>
  )
}
