import other from '@ersa/design/images/other.webp';

/** Rings on the water around the other person, while there is no picture of them. */
export function Waves({ small, moving }: { small: boolean; moving: boolean }) {
  return (
    <div className="absolute inset-0 grid place-items-center">
      <span className={`relative grid place-items-center ${small ? 'size-20' : 'size-44'}`}>
        {moving &&
          ['', '[animation-delay:0.8s]', '[animation-delay:1.6s]'].map((delay) => (
            <span
              key={delay}
              className={`absolute inset-0 animate-ripple rounded-full border-4 border-coral ${delay}`}
            />
          ))}
        <img src={other} alt="" className="size-full rounded-full bg-peach object-cover" />
      </span>
    </div>
  );
}
