import { useLocation } from 'react-router-dom'
import RoomControls from '../components/RoomControls.jsx'

export default function Home({ connected }) {
  const { state } = useLocation()
  return (
    <div className="lobby">
      <section className="poster" aria-label="Ayo Siut!">
        <div className="mast">
          <h1>
            <span>AYO</span> <em>SIUT!</em>
          </h1>
          <i className="shine" aria-hidden="true" />
        </div>
        <img
          className="duel"
          src="/duel-small.webp"
          srcSet="/duel-small.webp 720w, /duel-large.webp 1320w"
          sizes="(max-width: 420px) 86vw, (max-width: 900px) 410px, min(55vw, 74vh)"
          width="1320"
          height="852"
          decoding="async"
          alt="Maskot batu dan gunting berhadapan di arena"
          fetchPriority="high"
        />
        <div className="tagline">
          Batu <i aria-hidden="true" /> Gunting <i aria-hidden="true" /> Kertas
        </div>
      </section>
      <RoomControls connected={connected} notice={state?.notice} />
    </div>
  )
}
