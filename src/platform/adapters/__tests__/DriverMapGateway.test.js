import { backendGateway } from '../LegacyBackendGateway'
import {
  DRIVER_MAP_EVENTS,
  DriverMapGateway,
} from '../DriverMapGateway'

jest.mock('../LegacyBackendGateway', () => ({
  backendGateway: {
    arrivedVotingOrder: jest.fn().mockResolvedValue({ status: 'ok' }),
    confirmVotingCode: jest.fn().mockResolvedValue({ status: 'ok' }),
    makeRoutePoints: jest.fn(),
    reverseGeocode: jest.fn(),
    setOrderState: jest.fn().mockResolvedValue({ status: 'ok' }),
  },
}))

function createRuntime() {
  const handlers = []
  const listeners = []
  return {
    registerHandler: handler => {
      handlers.push(handler)
      return () => handlers.splice(handlers.indexOf(handler), 1)
    },
    subscribe: listener => {
      listeners.push(listener)
      return () => listeners.splice(listeners.indexOf(listener), 1)
    },
    publish: event => listeners.slice().forEach(listener => listener(event)),
    dispatch: async action => {
      for (const handler of handlers.slice())
        await handler(action)
    },
  }
}

describe('DriverMapGateway', () => {
  beforeEach(() => jest.clearAllMocks())

  it('executes lifecycle mutations behind the contract and publishes success', async() => {
    const runtime = createRuntime()
    const gateway = new DriverMapGateway(runtime)
    const listener = jest.fn()
    const unmount = gateway.mount()
    gateway.subscribe(listener)

    await gateway.arrive('42', true)

    expect(backendGateway.setOrderState).toHaveBeenCalledWith('42', 4)
    expect(backendGateway.arrivedVotingOrder).toHaveBeenCalledWith('42')
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      type: DRIVER_MAP_EVENTS.Arrived,
      payload: { orderId: '42' },
    }))
    unmount()
  })

  it('normalizes backend rejection and publishes a failure event', async() => {
    backendGateway.setOrderState.mockResolvedValueOnce({
      status: 'error',
      message: 'wrong state',
    })
    const runtime = createRuntime()
    const gateway = new DriverMapGateway(runtime)
    const listener = jest.fn()
    gateway.mount()
    gateway.subscribe(listener)

    await expect(gateway.start('42')).rejects.toEqual(expect.objectContaining({
      code: 'BACKEND_RESPONSE_ERROR',
      message: 'wrong state',
    }))

    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      type: DRIVER_MAP_EVENTS.Failed,
      payload: expect.objectContaining({
        actionType: 'driver.order.start',
        orderId: '42',
        code: 'BACKEND_RESPONSE_ERROR',
        message: 'wrong state',
      }),
    }))
  })

  it('confirms voting boarding and starts the order through one action', async() => {
    const runtime = createRuntime()
    const gateway = new DriverMapGateway(runtime)
    const listener = jest.fn()
    gateway.mount()
    gateway.subscribe(listener)

    await gateway.confirmBoarding('42', '1234')

    expect(backendGateway.confirmVotingCode).toHaveBeenCalledWith('42', '1234')
    expect(backendGateway.setOrderState).toHaveBeenCalledWith('42', 5, '1234')
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      type: DRIVER_MAP_EVENTS.BoardingConfirmed,
      payload: { orderId: '42' },
    }))
  })

  it('routes presentation and application requests through events', async() => {
    const runtime = createRuntime()
    const gateway = new DriverMapGateway(runtime)
    const listener = jest.fn()
    gateway.mount()
    gateway.subscribe(listener)

    await gateway.openCard('42')
    await gateway.requestAreas([[1, 2], [3, 4]])

    expect(listener.mock.calls.map(([event]) => event.type)).toEqual([
      DRIVER_MAP_EVENTS.CardOpened,
      DRIVER_MAP_EVENTS.AreasRequested,
    ])
  })

  it('uses Command API intents instead of legacy lifecycle calls when configured', async() => {
    const runtime = createRuntime()
    const commandTransport = { send: jest.fn().mockResolvedValue({ accepted: true }) }
    const gateway = new DriverMapGateway(runtime, commandTransport)
    const listener = jest.fn()
    gateway.mount()
    gateway.subscribe(listener)

    await gateway.confirmBoarding('42', '1234')

    expect(commandTransport.send).toHaveBeenCalledWith(
      '42',
      'driver.order.confirm_boarding',
      { boardingCode: '1234' },
      expect.objectContaining({
        source: 'driver.interface',
        correlationId: expect.any(String),
      }),
    )
    expect(backendGateway.confirmVotingCode).not.toHaveBeenCalled()
    expect(backendGateway.setOrderState).not.toHaveBeenCalled()
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      type: DRIVER_MAP_EVENTS.BoardingConfirmed,
      payload: { orderId: '42' },
    }))
  })
})
