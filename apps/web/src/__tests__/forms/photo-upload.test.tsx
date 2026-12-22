/** UNI-4253: photos chosen in two goes must all be kept, whichever finishes first, and the page must know when to wait. */
import * as React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PhotoUpload, type UploadedPhoto } from '@/components/upload/PhotoUpload';

const requests: { finish: () => void }[] = [];

class FakeRequest {
  upload = { addEventListener: () => undefined };
  status = 200;
  timeout = 0;
  responseText = '';
  private on: Record<string, () => void> = {};
  addEventListener(name: string, fn: () => void) {
    this.on[name] = fn;
  }
  open() {}
  send(form: FormData) {
    const { name } = form.get('file') as File;
    requests.push({
      finish: () => {
        this.responseText = JSON.stringify({ secure_url: `https://res.cloudinary.com/x/upload/${name}` });
        this.on.load();
      },
    });
  }
}

function Page() {
  const [photos, setPhotos] = React.useState<UploadedPhoto[]>([]);
  const [busy, setBusy] = React.useState(false);
  return (
    <>
      <PhotoUpload photos={photos} onPhotosChange={setPhotos} onUploadingChange={setBusy} maxPhotos={5} />
      <output>{`${photos.map((photo) => photo.name).join(',')}|${busy ? 'wait' : 'go'}`}</output>
    </>
  );
}

it('keeps both batches when the second one finishes first', async () => {
  global.XMLHttpRequest = FakeRequest as unknown as typeof XMLHttpRequest;
  global.fetch = jest.fn(async () => ({
    json: async () => ({
      success: true,
      uploadUrl: '/up',
      params: { apiKey: 'made-up', timestamp: 1, signature: 'made-up', folder: 'f' },
    }),
  })) as unknown as typeof fetch;
  const { container } = render(<Page />);
  const input = container.querySelector('input[type="file"]')!;
  for (const name of ['one.png', 'two.png'])
    fireEvent.change(input, { target: { files: [new File(['x'], name, { type: 'image/png' })] } });
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(screen.getByRole('status').textContent).toBe('|wait');
  await act(async () => requests[1].finish());
  expect(screen.getByRole('status').textContent).toBe('two.png|wait');
  await act(async () => requests[0].finish());
  expect(screen.getByRole('status').textContent).toBe('two.png,one.png|go');
});
